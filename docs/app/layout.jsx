import { Footer, Layout, Navbar } from 'nextra-theme-docs'
import { Head, Search } from 'nextra/components'
import { getPageMap } from 'nextra/page-map'
import 'nextra-theme-docs/style.css'
import './theme.css'
import { repositoryUrl, siteDescription, siteTitle } from '../site/config.mjs'

export const metadata = {
  title: {
    default: siteTitle,
    template: `%s - ${siteTitle}`
  },
  description: siteDescription
}

const navbar = <Navbar logo={<b>{siteTitle}</b>} projectLink={repositoryUrl} />
const footer = <Footer>Squirrel contributors {new Date().getFullYear()}</Footer>

export default async function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <Head
        color={{
          hue: { light: 271, dark: 271 },
          saturation: { light: 85, dark: 90 },
          lightness: { light: 48, dark: 68 }
        }}
        backgroundColor={{ light: '#ffffff', dark: '#07050b' }}
      />
      <body>
        <Layout
          navbar={navbar}
          footer={footer}
          pageMap={await getPageMap()}
          search={<Search placeholder="Search documentation" />}
        >
          {children}
        </Layout>
      </body>
    </html>
  )
}
