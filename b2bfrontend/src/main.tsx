import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AccessProvider } from '@/context/AccessContext'
import { CatalogProvider } from '@/context/CatalogContext'
import { ShopProvider } from '@/context/ShopContext'
import { SiteContentProvider } from '@/context/SiteContentContext'
import { SiteContactProvider } from '@/lib/site-contact'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SiteContentProvider>
      <SiteContactProvider>
        <AccessProvider>
          <CatalogProvider>
            <ShopProvider>
              <App />
            </ShopProvider>
          </CatalogProvider>
        </AccessProvider>
      </SiteContactProvider>
    </SiteContentProvider>
  </StrictMode>,
)
