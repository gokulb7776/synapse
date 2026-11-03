import { createContext, useContext, useState } from 'react';

const GraphContext = createContext({
  activeCypher: '',
  setActiveCypher: () => {},
});

export function GraphProvider({ children }) {
  const [activeCypher, setActiveCypher] = useState('');

  return (
    <GraphContext.Provider value={{ activeCypher, setActiveCypher }}>
      {children}
    </GraphContext.Provider>
  );
}

export function useGraphContext() {
  return useContext(GraphContext);
}
