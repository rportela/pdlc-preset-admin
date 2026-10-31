import { baseApi as api } from "./base";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    listItems: build.query<ListItemsApiResponse, ListItemsApiArg>({
      query: (queryArg) => ({
        url: `/api/items`,
        params: {
          q: queryArg.q,
          page: queryArg.page,
          pageSize: queryArg.pageSize,
          fail: queryArg.fail,
        },
      }),
    }),
    createItem: build.mutation<CreateItemApiResponse, CreateItemApiArg>({
      query: (queryArg) => ({
        url: `/api/items`,
        method: "POST",
        body: queryArg.itemCreate,
      }),
    }),
    getItem: build.query<GetItemApiResponse, GetItemApiArg>({
      query: (queryArg) => ({ url: `/api/items/${queryArg.id}` }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as api };
export type ListItemsApiResponse =
  /** status 200 Successful Response */ ItemPage;
export type ListItemsApiArg = {
  /** Trimmed; keeps items whose name contains it, case-insensitive. Empty means absent. */
  q?: string | null;
  page?: number;
  pageSize?: number;
  /** Exactly 1 answers 500 before any validation; other values are ignored. Exists only to prove the server error is rendered. */
  fail?: string | null;
};
export type CreateItemApiResponse =
  /** status 201 Created; name is stored trimmed and a missing description becomes null. */ Item;
export type CreateItemApiArg = {
  itemCreate: ItemCreate;
};
export type GetItemApiResponse = /** status 200 Successful Response */ Item;
export type GetItemApiArg = {
  id: string;
};
export type Item = {
  /** Opaque */
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
};
export type ItemPage = {
  items: Item[];
  /** Items after the q filter */
  total: number;
  page: number;
  pageSize: number;
};
export type Error = {
  error: "invalid" | "not_found" | "unsupported_media_type" | "internal";
  message: string;
  /** Only on 422: the problem of each invalid field (name, description, body, page, pageSize). */
  fields?: {
    [key: string]: string;
  };
};
export type ItemCreate = {
  /** Trimmed before validation; 1 to 120 characters. */
  name: string;
  description?: string | null;
};
export const { useListItemsQuery, useCreateItemMutation, useGetItemQuery } =
  injectedRtkApi;
