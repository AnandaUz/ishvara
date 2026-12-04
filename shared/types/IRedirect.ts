export interface IRedirect {
  _id?: string;
  slug: string;
  targetUrl: string;
  projectId: number;
  title?: string;
  clicks?: number;
  lastClickAt?: Date | string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}
