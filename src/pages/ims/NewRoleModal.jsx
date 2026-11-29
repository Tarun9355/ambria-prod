import { useState } from "react";
import { Modal } from "../../components/ui";

// ═══ Create a role (Admin → Users & Roles) ═══
// The app's own dialog in place of the browser's prompt ("tarun9355.github.io says - New role name:"), owner ask 2026-11-29.
// Says why it can't create (empty, or a role by that name already exists - any case), and creates on Enter.
export default function NewRoleModal({ open, onClose, existingRoles = [], onCreate }) {
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const trimmed = name.trim();
  const dup = !!trimmed && existingRoles.some((r) => String(r).trim().toLowerCase() === trimmed.toLowerCase());
  const error = !trimmed ? "Type a name for the role." : dup ? `A role called "${trimmed}" already exists.` : "";
  const close = () => { setName(""); setTried(false); onClose(); };
  const submit = (e) => {
    e?.preventDefault();
    setTried(true);
    if (error) return;
    onCreate(trimmed);
    close();
  };
  return (
    <Modal open={open} onClose={close} title="Create role">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="new-role-name" className="block text-sm font-medium text-gray-700">Role name</label>
          <input id="new-role-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60}
            placeholder="e.g. Dept Head - Paint" aria-invalid={tried && !!error} aria-describedby="new-role-hint"
            className={"mt-1.5 w-full h-10 rounded-xl border px-3 text-base sm:text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 "
              + (tried && error ? "border-red-300 focus:ring-red-500/30" : "border-gray-200 focus:ring-indigo-500/30 focus:border-indigo-500")} />
          <p id="new-role-hint" className={"mt-1.5 text-xs " + (tried && error ? "text-red-600" : "text-gray-500")}>
            {tried && error ? error : "It starts with Dashboard only. Set what it can open with Manage Access."}
          </p>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={close} className="h-10 px-4 rounded-xl text-sm font-semibold ring-1 ring-gray-200 text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">Cancel</button>
          <button type="submit" className="h-10 px-4 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1">Create role</button>
        </div>
      </form>
    </Modal>
  );
}
