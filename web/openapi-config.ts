import type { ConfigFile } from '@rtk-query/codegen-openapi';

export default {
  schemaFile: '../api/openapi.json',
  apiFile: './src/api/base.ts',
  apiImport: 'baseApi',
  outputFile: './src/api/generated.ts',
  exportName: 'api',
  hooks: true,
} satisfies ConfigFile;
