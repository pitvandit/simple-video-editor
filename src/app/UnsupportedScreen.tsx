import { AppLogo } from '@/components/AppLogo/AppLogo'
import styles from './UnsupportedScreen.module.scss'

export function UnsupportedScreen() {
  return (
    <div className={styles.screen}>
      <main className={styles.main}>
        <AppLogo className={styles.logo} />
        <h1>LocalCut</h1>
        <p>
          This editor needs a screen at least 1024 px wide. Open LocalCut on a desktop or laptop.
        </p>
      </main>
      <footer className={styles.footer}>Author: Piotr Czarnecki</footer>
    </div>
  )
}
