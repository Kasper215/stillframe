import { StillframeApp } from './ui/StillframeApp'
import { stillframeApi } from './features/catalog'

export default function App() {
  return <StillframeApp api={stillframeApi} />
}
