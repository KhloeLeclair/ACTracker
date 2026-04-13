/** Generate a simple random ID. Uses crypto.randomUUID() available in Workers runtime. */
export function newId(): string {
  return crypto.randomUUID()
}
