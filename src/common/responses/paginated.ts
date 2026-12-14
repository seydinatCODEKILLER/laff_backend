export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export class Paginated<T> {
  constructor(
    readonly items: T[],
    readonly meta: PaginationMeta,
  ) {}
}
