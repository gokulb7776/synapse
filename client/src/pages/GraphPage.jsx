import { useSearchParams } from 'react-router-dom';
import GraphView from '../components/graph/GraphView.jsx';

/**
 * Graph Page — Full-page interactive knowledge graph explorer.
 */
export default function GraphPage() {
  const [searchParams] = useSearchParams();
  const centerId = searchParams.get('center');

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <GraphView initialCenter={centerId} />
    </div>
  );
}
