import Script from 'next/script'
export default function Home(){
 return <><div id="app"></div><div id="overlay"></div><Script src="/app.js?v=5" strategy="afterInteractive"/></>
}
