export interface GithubInstallation {
  id: number;
  account?: {
    id?: number;
    login?: string;
    /** 'User' u 'Organization' */
    type?: string;
  };
}

export interface GithubInstallationsResponse {
  installations: GithubInstallation[];
}
