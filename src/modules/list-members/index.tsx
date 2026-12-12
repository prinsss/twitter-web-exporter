import { CommonModuleUI } from '@/components/module-ui';
import { Extension, ExtensionType } from '@/core/extensions';
import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/-5VwQkb7axZIxFkFS44iWw/ListMembers
// https://api.x.com/graphql/vhBVZinIA-6EEuLCbXbgrw/listMembersQuery
const ListMembersInterceptor = timelineInterceptor(['ListMembers', 'listMembersQuery']);

export default class ListMembersModule extends Extension {
  name = 'ListMembersModule';

  type = ExtensionType.USER;

  intercept() {
    return ListMembersInterceptor;
  }

  render() {
    return CommonModuleUI;
  }
}
