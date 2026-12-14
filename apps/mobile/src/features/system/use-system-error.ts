import { useEffect } from "react";

export function useSystemError(error: Error): void {
  useEffect(() => {
    console.error(error);
  }, [error]);
}
