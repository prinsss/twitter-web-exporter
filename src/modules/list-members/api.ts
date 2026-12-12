import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/-5VwQkb7axZIxFkFS44iWw/ListMembers
// https://api.x.com/graphql/vhBVZinIA-6EEuLCbXbgrw/listMembersQuery
export const ListMembersInterceptor = timelineInterceptor(['ListMembers', 'listMembersQuery']);
