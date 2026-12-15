import { EXAMPLE_FILES } from './examples.files.ts'
import { buildExamples, type Example } from './examples.ts'

/** /examples 页面、结构化数据与 llms-full.txt 共用的示例清单 */
export const EXAMPLES: readonly Example[] = buildExamples(EXAMPLE_FILES)
