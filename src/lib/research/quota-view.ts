import { QUOTA_LABEL, quotaStatus, type QuotaKind } from "./api-mode";

export async function quotaView(userId: string) {
  const q = await quotaStatus(userId);
  return (Object.keys(q) as QuotaKind[]).map((k) => ({ ...q[k], label: QUOTA_LABEL[k] }));
}
