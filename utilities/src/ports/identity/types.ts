// Identity: the funder's sign-in directory (Google Workspace, Microsoft Entra ID or Okta).
// Every adapter returns the same shape, so Sign-In sync never knows which provider it is talking to.

export type ProviderKey = "google" | "microsoft_entra_id" | "okta";

export type DirectoryUser = {
  subject: string;   // the provider's stable ID for the person
  email: string;
  name: string;
  active: boolean;   // false when the account is suspended or disabled
};

export interface Directory {
  provider: ProviderKey;
  list(): Promise<DirectoryUser[]>;
}
