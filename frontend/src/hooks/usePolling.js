import { useEffect, useRef } from 'react';

// Runs the latest version of `task` every few seconds, so screens update without a refresh.
export default function usePolling(task, ms = 5000) {
  const latest = useRef(task);
  latest.current = task;
  useEffect(() => {
    const timer = setInterval(() => latest.current(), ms);
    return () => clearInterval(timer);
  }, [ms]);
}
