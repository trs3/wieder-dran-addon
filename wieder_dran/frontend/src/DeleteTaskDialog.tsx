import { useState } from "react";
import { Trash2 } from "lucide-react";
import { errorMessage } from "./api";
import type { Task } from "./types";
import { Modal } from "./UI";

export default function DeleteTaskDialog({
  task,
  onCancel,
  onDelete,
}: {
  task: Task;
  onCancel: () => void;
  onDelete: (task: Task) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function confirmDelete() {
    setBusy(true);
    try {
      await onDelete(task);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Aufgabe endgültig löschen?"
      onClose={() => !busy && onCancel()}
    >
      <p>
        „<strong>{task.title}</strong>“ und der gesamte Verlauf werden gelöscht.
        Das kannst du nicht rückgängig machen.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="detail-actions">
        <button className="button subtle" disabled={busy} onClick={onCancel}>
          Abbrechen
        </button>
        <button
          className="button danger"
          disabled={busy}
          onClick={confirmDelete}
        >
          <Trash2 size={17} />
          {busy ? "Wird gelöscht …" : "Endgültig löschen"}
        </button>
      </div>
    </Modal>
  );
}
