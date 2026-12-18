import type { Metadata } from 'next'
export const metadata: Metadata = { title: 'Deal Workspace', description: 'Sales and deal management workspace' }
export default function Layout({children}:{children:React.ReactNode}) {
 return <html lang="en"><head><link rel="stylesheet" href="/style.css?v=4"/></head><body>{children}</body></html>
}
