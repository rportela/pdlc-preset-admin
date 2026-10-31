import { api as generatedApi } from './generated';

export const api = generatedApi.enhanceEndpoints({
  endpoints: {
    listItems: { providesTags: () => [{ type: 'Item', id: 'LIST' }] },
    getItem: { providesTags: (result) => (result ? [{ type: 'Item', id: result.id }] : []) },
    createItem: { invalidatesTags: [{ type: 'Item', id: 'LIST' }] },
  },
});

export const { useListItemsQuery, useGetItemQuery, useCreateItemMutation } = api;
