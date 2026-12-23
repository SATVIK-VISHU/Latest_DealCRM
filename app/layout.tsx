import type { Metadata } from 'next'
export const metadata: Metadata = { title: 'Deal Workspace', description: 'Sales and deal management workspace' }
export default function Layout({children}:{children:React.ReactNode}) {
 return <html lang="en"><head><link rel="stylesheet" href="/style.css?v=7"/></head><body>{children}</body></html>
}
