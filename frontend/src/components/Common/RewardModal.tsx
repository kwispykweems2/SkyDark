import { useState, useEffect } from "react";
import Modal from "./Modal";
import StarRow from "./StarRow";
import EmojiPicker from "../Tasks/EmojiPicker";
import type { Reward, RewardDraft } from "../../types/rewards";

interface RewardModalProps {
  open: boolean;
  reward?: Reward | null;
  members: { id: string; name: string }[];
  chores: { id: string; title: string; assignee_id: string; icon?: string | null }[];
  onClose: () => void;
  onSave: (reward: RewardDraft) => void;
}

const chip = (on: boolean) =>
  `btn-chip ${on ? "bg-skydark-accent-bg ring-2 ring-skydark-accent text-skydark-text" : "bg-gray-100 text-skydark-text-secondary"}`;

export default function RewardModal({ open, reward, members, chores, onClose, onSave }: RewardModalProps) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [stars, setStars] = useState(5);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [taskId, setTaskId] = useState("");
  const [repeatable, setRepeatable] = useState(true);

  useEffect(() => {
    if (!open) return;
    setName(reward?.name ?? "");
    setIcon(reward?.icon ?? "");
    setStars(reward?.points ?? 5);
    setMemberIds(reward?.memberIds ?? []);
    setTaskId(reward?.taskId ?? "");
    setRepeatable(reward?.repeatable ?? true);
  }, [open, reward]);

  const choreGone = !!taskId && !chores.some((c) => c.id === taskId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || choreGone) return;
    onSave({ name: name.trim(), icon, points: stars, memberIds: taskId ? [] : memberIds, taskId: taskId || undefined, repeatable });
    onClose();
  };

  const toggleMember = (id: string) =>
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));

  const label = "block text-sm font-medium text-skydark-text mb-1.5";

  return (
    <Modal open={open} onClose={onClose} title={reward ? "Edit reward" : "Add reward"} variant="slideRight">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label className={label}>Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="input-skydark w-full"
            placeholder="e.g. Ice cream trip"
            required
          />
        </div>
        <div>
          <span className={label}>Emoji</span>
          <EmojiPicker value={icon} onChange={setIcon} />
        </div>
        <div>
          <label className={label} htmlFor="reward-chore">Earned by</label>
          <select id="reward-chore" value={taskId} onChange={(e) => setTaskId(e.target.value)} className="input-skydark w-full">
            <option value="">Stars from any chore</option>
            {choreGone && <option value={taskId}>Chore was removed, pick another</option>}
            {chores.map((c) => (
              <option key={c.id} value={c.id}>
                {`${c.icon ? `${c.icon} ` : ""}${c.title} (${members.find((m) => m.id === c.assignee_id)?.name ?? "unassigned"})`}
              </option>
            ))}
          </select>
        </div>
        {!taskId && (
          <div>
            <span className={label}>Who is it for?</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={!memberIds.length} onClick={() => setMemberIds([])} className={chip(!memberIds.length)}>
                Everyone
              </button>
              {members.map((m) => (
                <button key={m.id} type="button" aria-pressed={memberIds.includes(m.id)} onClick={() => toggleMember(m.id)} className={chip(memberIds.includes(m.id))}>
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <span className={label}>{taskId ? "Times the chore must be done" : "Stars needed"}</span>
          <StarRow value={stars} onChange={setStars} label={taskId ? "Times needed" : "Stars needed"} />
        </div>
        <div>
          <span className={label}>Type</span>
          <div className="flex gap-2">
            <button type="button" aria-pressed={repeatable} onClick={() => setRepeatable(true)} className={chip(repeatable)}>Resettable</button>
            <button type="button" aria-pressed={!repeatable} onClick={() => setRepeatable(false)} className={chip(!repeatable)}>One-off</button>
          </div>
        </div>
        <button type="submit" className="btn-primary w-full" disabled={choreGone}>
          {reward ? "Save" : "Add"}
        </button>
      </form>
    </Modal>
  );
}
