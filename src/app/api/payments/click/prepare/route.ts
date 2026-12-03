import { handleClickWebhook } from "../route";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handleClickWebhook(req);
}
