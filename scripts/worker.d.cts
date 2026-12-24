export function runBatch(options?: { maxBatches?: number; budgetMs?: number; scheduled?: boolean }): Promise<{ batches: number; drained: boolean }>
