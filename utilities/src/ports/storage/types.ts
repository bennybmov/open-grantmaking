// Document Storage contract: every provider lists the files under the funder's grants root folder the same way.
export type StoredFile = {
  id: string;            // the provider's file id
  name: string;
  link: string;          // where a person opens it
  mimeType: string;
  modified: string | null;
  hash: string | null;   // "<algorithm>:<value>", used to spot the same file stored twice
  folderPath: string;    // folder names from the root down, joined with "/"; "" for files in the root
};

export type StorageAdapter = { provider: string; list(rootId: string): Promise<StoredFile[]> };
