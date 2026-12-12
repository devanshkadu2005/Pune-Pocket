export { cn } from "cn"

// Supabase refuses a second email within a minute: "...you can only request this after 53 seconds." -> 53
export const waitSeconds = (msg: string) => Number(/after (\d+) seconds?/.exec(msg)?.[1] ?? 0)
