// Document Generation contract: render one named template with merge data into a document a person can open.
export type Generated = { link: string; name: string; path?: string };
export type DocgenAdapter = { provider: string; generate(template: string, data: Record<string, any>, name: string): Promise<Generated> };
