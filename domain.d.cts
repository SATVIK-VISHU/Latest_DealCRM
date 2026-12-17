declare const domain: {
 getState(): unknown
 execute(input: unknown): {status: number; data: unknown}
}
export = domain
