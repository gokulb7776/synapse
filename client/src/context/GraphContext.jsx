import { createContext, useContext, useState, useEffect } from 'react';
import { subscribeSessionReset } from '../services/sessionManager.js';

const GraphContext = createContext({
  activeCypher: '',
  setActiveCypher: () => {},
});

export function GraphProvider({ children }) {
  const [activeCypher, setActiveCypher] = useState('');

  useEffect(() => {
    return subscribeSessionReset(() => {
      setActiveCypher('');
    });
  }, []);

  return (
    <GraphContext.Provider value={{ activeCypher, setActiveCypher }}>
      {children}
    </GraphContext.Provider>
  );
}

export function useGraphContext() {
  return useContext(GraphContext);
}
