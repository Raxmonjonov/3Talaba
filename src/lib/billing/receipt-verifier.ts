import { createHash } from "node:crypto";
import { hasUsedReceiptMarker } from "@/lib/billing/orders";
import { formatUsd, formatUzs } from "@/lib/billing/plans";

export interface HiddenReceiptVerificationResult {
  decision: "APPROVED" | "REJECTED" | "UNAVAILABLE";
  publicMessage: string;
  providerTxMarker?: string;
  extractedSummary?: string;
}

interface ParsedVisionReceipt {
  isBankReceipt?: boolean;
  isQrOrInputScreenOnly?: boolean;
  isPaidSuccess?: boolean;
  currency?: string;
  transferAmount?: number;
  totalAmount?: number;
  transactionId?: string;
  allVisibleNumbers?: string;
  receiptDateTime?: string;
  paymentApp?: string;
}

const GEMINI_VISION_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
] as const;

const SYSTEM_PROMPT = [
  "You are a strict automated bank receipt auditor for Uzbekistan payment apps (Click, Uzum Bank, Payme, Uzcard, Humo).",
  "Inspect the uploaded image carefully and output ONLY valid JSON with these exact keys:",
  "{",
  '  "isBankReceipt": boolean, // true ONLY if this is an authentic completed transaction receipt from a banking/payment app',
  '  "isQrOrInputScreenOnly": boolean, // true if the image is just a QR code, a website screenshot, or an unpaid amount-entry screen BEFORE payment',
  '  "isPaidSuccess": boolean, // true ONLY if the receipt explicitly shows a completed/paid status (e.g. Muvaffaqiyatli, Успешно, Bajarildi, Проведено, Оплачено, To\'landi, green check)',
  '  "currency": string, // "UZS" (for so\'m / сум / UZS) or "USD" (if shown in $ / USD)',
  '  "transferAmount": number, // integer principal transfer amount WITHOUT fractional .00 or ,00 tiyin. Example: "256 000,00 сум" -> 256000',
  '  "totalAmount": number, // integer total debited amount including fee if shown, else same as transferAmount',
  '  "transactionId": string, // primary receipt / check / kvitansiya / RRN / tranzaksiya ID printed on the receipt',
  '  "allVisibleNumbers": string, // space-separated string of ALL check IDs, transaction numbers, fiscal IDs, or RRN numbers visible on the receipt',
  '  "receiptDateTime": string, // date and time printed on the receipt exactly as shown',
  '  "paymentApp": string // "click", "uzum", or other detected app name',
  "}",
  "CRITICAL RULES:",
  "1. Do NOT multiply by 100 when you see .00 or ,00 decimals! '256 000,00 UZS' is 256000.",
  "2. If the image is NOT a payment receipt (random photo, selfie, blank image, QR code image, or edited fake text), set isBankReceipt=false and isPaidSuccess=false.",
  "3. Never mention AI in any field.",
].join("\n");

function parseDataUrl(
  dataUrl: string,
): { mimeType: string; base64: string; buffer: Buffer } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim(),
  );
  if (!match || !match[1] || !match[2]) return null;
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength < 400) return null;
  return {
    mimeType: match[1],
    base64: match[2],
    buffer,
  };
}

function normalizeAlnum(raw: string | undefined): string {
  if (!raw) return "";
  return raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

async function inspectWithGeminiVision(
  mimeType: string,
  base64: string,
): Promise<ParsedVisionReceipt | null> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)?.trim();
  if (!apiKey) return null;

  for (const modelName of GEMINI_VISION_MODELS) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: SYSTEM_PROMPT }],
            },
            contents: [
              {
                role: "user",
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: base64,
                    },
                  },
                  {
                    text: "Extract the payment receipt fields as strict JSON.",
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.05,
              responseMimeType: "application/json",
            },
          }),
        },
      );
      clearTimeout(timeout);

      if (!res.ok) continue;
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!rawText) continue;

      const cleanedJson = rawText
        .replace(/^```json\s*/i, "")
        .replace(/```\s*$/, "")
        .trim();
      return JSON.parse(cleanedJson) as ParsedVisionReceipt;
    } catch {
      continue;
    }
  }

  return null;
}

async function inspectWithOpenAiVision(
  mimeType: string,
  base64: string,
): Promise<ParsedVisionReceipt | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.05,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: "Extract the payment receipt fields as strict JSON." },
              {
                type: "image_url",
                image_url: { url: `data:${mimeType};base64,${base64}` },
              },
            ],
          },
        ],
      }),
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = json.choices?.[0]?.message?.content?.trim();
    if (!rawText) return null;
    return JSON.parse(rawText) as ParsedVisionReceipt;
  } catch {
    return null;
  }
}

export async function verifyPaymentReceiptHidden(params: {
  imageDataUrl: string;
  paymentNumber: string;
  expectedAmountUzs: number;
  expectedAmountUsd: number;
  planName: "PRO" | "MAX";
}): Promise<HiddenReceiptVerificationResult> {
  const normPaymentNumber = normalizeAlnum(params.paymentNumber).slice(0, 48);
  if (normPaymentNumber.length < 4) {
    return {
      decision: "REJECTED",
      publicMessage:
        "Chekdagi to'lov (tranzaksiya) raqamini kamida 4 ta belgi bilan to'liq kiriting.",
    };
  }

  // 1. Check duplicate user-entered paymentNumber
  const payNumMarker = `PAYNUM:${normPaymentNumber}`;
  if (await hasUsedReceiptMarker(payNumMarker)) {
    return {
      decision: "REJECTED",
      publicMessage:
        "Ushbu to'lov raqami tizimda avval ishlatilgan. Yangi to'lov ma'lumotini kiriting.",
    };
  }

  const parsedImg = parseDataUrl(params.imageDataUrl);
  if (!parsedImg) {
    return {
      decision: "REJECTED",
      publicMessage: "Yuklangan chek fayli yaroqsiz. To'lov cheki skrinshotini yuklang.",
    };
  }

  // 2. Exact binary image hash anti-replay check
  const shaMarker = `SHA:${createHash("sha256").update(parsedImg.buffer).digest("hex").slice(0, 24)}`;
  if (await hasUsedReceiptMarker(shaMarker)) {
    return {
      decision: "REJECTED",
      publicMessage: "Ushbu to'lov cheki avval ishlatilgan. Yangi to'lov chekini yuklang.",
    };
  }

  // 3. Hidden multimodal inspection
  const extracted =
    (await inspectWithGeminiVision(parsedImg.mimeType, parsedImg.base64)) ??
    (await inspectWithOpenAiVision(parsedImg.mimeType, parsedImg.base64));

  if (!extracted) {
    return {
      decision: "UNAVAILABLE",
      publicMessage:
        "To'lov raqamingiz va chekingiz qabul qilindi. Tekshiruv yakunlanishi bilan obunangiz faollashadi.",
      providerTxMarker: `${payNumMarker}|${shaMarker}`,
    };
  }

  if (extracted.isQrOrInputScreenOnly) {
    return {
      decision: "REJECTED",
      publicMessage:
        "Bu to'lov cheki emas (QR-kod yoki to'lovdan oldingi oyna yuklandi). To'lov yakunlangach chiqqan chekni yuklang.",
    };
  }

  if (!extracted.isBankReceipt || !extracted.isPaidSuccess) {
    return {
      decision: "REJECTED",
      publicMessage:
        "To'lov cheki tasdiqlanmadi. Click yoki Uzum Bank ilovasida yakunlangan («Muvaffaqiyatli») chekni yuklang.",
    };
  }

  // 4. Validate amount (supports UZS ±5% exchange/fee tolerance OR exact USD)
  const currency = (extracted.currency ?? "UZS").toUpperCase();
  const transferAmt = Math.round(Number(extracted.transferAmount ?? 0));
  const totalAmt = Math.round(Number(extracted.totalAmount ?? 0));

  let amountValid = false;
  if (currency === "USD") {
    const minUsd = Math.floor(params.expectedAmountUsd * 0.96);
    const maxUsd = Math.ceil(params.expectedAmountUsd * 1.05);
    amountValid =
      (transferAmt >= minUsd && transferAmt <= maxUsd) ||
      (totalAmt >= minUsd && totalAmt <= maxUsd);
  } else {
    const minUzs = Math.round(params.expectedAmountUzs * 0.95);
    const maxUzs = Math.round(params.expectedAmountUzs * 1.05);
    amountValid =
      (transferAmt >= minUzs && transferAmt <= maxUzs) ||
      (totalAmt >= minUzs && totalAmt <= maxUzs);
  }

  if (!amountValid) {
    const detected = transferAmt || totalAmt;
    return {
      decision: "REJECTED",
      publicMessage:
        detected > 0
          ? `Chekdagi summa tanlangan ${params.planName} tarif summasiga (${formatUsd(params.expectedAmountUsd)} / ${formatUzs(params.expectedAmountUzs)}) mos kelmadi.`
          : `Chekda ${formatUsd(params.expectedAmountUsd)} (${formatUzs(params.expectedAmountUzs)}) to'lov summasi aniqlanmadi.`,
    };
  }

  // 5. Cross-check entered paymentNumber against visible transaction/check numbers on the receipt
  const txToken = normalizeAlnum(extracted.transactionId).slice(0, 48);
  const visiblePool = normalizeAlnum(
    `${extracted.transactionId ?? ""} ${extracted.allVisibleNumbers ?? ""}`,
  );

  if (txToken.length >= 4 && visiblePool.length >= 4) {
    const matchesEntered =
      visiblePool.includes(normPaymentNumber) ||
      normPaymentNumber.includes(txToken) ||
      (normPaymentNumber.length >= 5 &&
        txToken.includes(normPaymentNumber.slice(-5)));

    if (!matchesEntered) {
      return {
        decision: "REJECTED",
        publicMessage:
          "Kiritilgan to'lov raqami yuklangan chekdagi tranzaksiya raqamiga mos kelmadi. Chekdagi raqamni tekshirib qayta kiriting.",
      };
    }
  }

  // 6. Check duplicate extracted transactionId
  const uniqueTxMarker = txToken ? `TX:${txToken}` : "";
  if (uniqueTxMarker && (await hasUsedReceiptMarker(uniqueTxMarker))) {
    return {
      decision: "REJECTED",
      publicMessage: "Ushbu tranzaksiya cheki tizimda avval ro'yxatdan o'tkazilgan.",
    };
  }

  const combinedMarker = [payNumMarker, uniqueTxMarker, shaMarker]
    .filter(Boolean)
    .join("|");

  const summaryParts = [
    params.planName,
    extracted.paymentApp ? extracted.paymentApp.toUpperCase() : "QR",
    `#${params.paymentNumber.trim()}`,
    extracted.receiptDateTime || "",
  ].filter(Boolean);

  return {
    decision: "APPROVED",
    publicMessage: `To'lov tasdiqlandi! ${params.planName} obunangiz faollashtirildi.`,
    providerTxMarker: combinedMarker,
    extractedSummary: summaryParts.join(" · "),
  };
}
