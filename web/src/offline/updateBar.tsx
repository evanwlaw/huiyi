import { useEffect, useState } from 'react'
import { useText } from '../i18n.tsx'
import { useOffline } from './offline.ts'

/**
 * Says that a newer version is on the device, while no session is open.
 * It appears only as a page opens or the learner comes back to the tab, so
 * that it moves nothing under a finger. `isUnsaved`: answers would be lost.
 */
export function UpdateBar({ page, isPracticing, isUnsaved }: { page: string; isPracticing: boolean; isUnsaved: boolean }) {
  const { t } = useText()
  const isReady = useOffline() === 'update'
  const [isShown, setShown] = useState(isReady)
  useEffect(() => {
    setShown(isReady)
  }, [page]) // not isReady: see above
  useEffect(() => {
    const onReturn = () => { if (document.visibilityState === 'visible') setShown(isReady) }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [isReady])
  if (!isShown || isUnsaved || isPracticing) return null
  return (
    <div className="update-bar" data-testid="update">
      <span role="status">{t('update.ready')}</span>
      <button type="button" className="button" onClick={() => window.location.reload()}>{t('update.now')}</button>
    </div>
  )
}
