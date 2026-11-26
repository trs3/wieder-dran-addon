import { useCallback, useState } from "react";

// Kept in the shell so filters survive visits to planning and history.
export function useTaskFilters() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [member, setMember] = useState("");
  const [status, setStatus] = useState("all");
  const [filters, setFilters] = useState(false);
  const [laterOpen, setLaterOpen] = useState(false);
  const [limits, setLimits] = useState<Record<string, number>>({});
  const reset = useCallback(() => {
    setQuery("");
    setStatus("all");
    setLimits({});
  }, []);
  return {
    query,
    setQuery,
    category,
    setCategory,
    member,
    setMember,
    status,
    setStatus,
    filters,
    setFilters,
    laterOpen,
    setLaterOpen,
    limits,
    setLimits,
    reset,
  };
}
