export interface Entry {
  id: number;
  postId: number;
  name: string;
  email: string;
  body: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface EntriesResponse {
  data: Entry[];
  meta: PaginationMeta;
}
