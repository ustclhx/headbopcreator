import { type ComponentType, lazy, Suspense } from 'react'

// 做出结果后才加载；分包加载失败时不显示，不影响结果区
const Card = lazy(
  (): Promise<{ default: ComponentType }> =>
    import('./AiQuestionCard.tsx').catch(() => ({ default: () => null })),
)

export const AiQuestion = () => (
  <Suspense fallback={null}>
    <Card />
  </Suspense>
)
