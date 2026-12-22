// Breaks a URL so chat clients and editors don't turn it into a live link:
// https://chat.example/1 -> hxxps[://]chat[.]example/1. Every source URL is defanged
// before it leaves the server (REST and MCP); the original stays in the database.
export function defangUrl(value: string): string {
  return value
    .replace(/^(\s*)http/i, (_, space: string) => `${space}hxxp`)
    .replace(/^(\s*[^:/\s]*):(\/\/)?/, (_, scheme: string, slashes?: string) => `${scheme}[:${slashes ?? ''}]`)
    .replaceAll('.', '[.]');
}
