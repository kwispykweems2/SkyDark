import { useState, useEffect } from "react";
import { useAppContext } from "../contexts/AppContext";
import { useSkydarkDataContext } from "../contexts/SkydarkDataContext";
import PinPrompt from "../components/Common/PinPrompt";
import RewardModal from "../components/Common/RewardModal";
import FloatingActionButton from "../components/Common/FloatingActionButton";
import { serviceRedeemReward, serviceAddReward, serviceDeleteReward, serviceUpdateReward } from "../lib/skyDarkApi";
import StarRow from "../components/Common/StarRow";
import type { Reward, RewardDraft } from "../types/rewards";
import { avatarStyle } from "../lib/colors";

const STORAGE_REWARDS = "skydark_rewards";
const STORAGE_POINTS = "skydark_rewards_points";

const MAX_STARS = 10;

const sample = (id: string, name: string, points: number, icon: string): Reward => ({
  id, name, points, icon, memberIds: [], repeatable: true, redeemedBy: [], progress: {},
});

const DEFAULT_REWARDS: Reward[] = [
  sample("r1", "Ice cream trip", 8, "🍦"),
  sample("r2", "Movie night", 10, "🎬"),
  sample("r3", "Extra screen time", 3, "📱"),
];

const DEFAULT_POINTS: Record<string, number> = { "1": 3, "2": 5, "3": 1, "4": 8 };

/** Rewards saved by an older version lack the newer fields. */
function upgradeReward(r: Partial<Reward> & { id: string; name: string }): Reward {
  return {
    ...sample(r.id, r.name, 1, ""),
    ...r,
    points: Math.min(MAX_STARS, Math.max(1, r.points ?? 1)),
  };
}

function loadRewards(): Reward[] {
  try {
    const raw = localStorage.getItem(STORAGE_REWARDS);
    if (raw) {
      const parsed = JSON.parse(raw) as Reward[];
      if (Array.isArray(parsed)) return parsed.map(upgradeReward);
    }
  } catch {
    // ignore
  }
  return DEFAULT_REWARDS;
}

function loadPoints(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_POINTS);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, number>;
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_POINTS };
}

export default function RewardsView() {
  const skydark = useSkydarkDataContext();
  const { familyMembers, verifyPin, isFeatureLocked } = useAppContext();
  const [localRewards, setLocalRewards] = useState<Reward[]>(loadRewards);
  const [localPoints, setLocalPoints] = useState<Record<string, number>>(loadPoints);
  const [showRedeemPin, setShowRedeemPin] = useState(false);
  const [pendingRedeem, setPendingRedeem] = useState<{ memberId: string; rewardId: string } | null>(null);
  const [showManagePin, setShowManagePin] = useState(false);
  const [pendingManageAction, setPendingManageAction] = useState<"add" | { edit: Reward } | { delete: string } | { save: RewardDraft; id?: string } | null>(null);
  const [editing, setEditing] = useState<Reward | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  const serverPoints = skydark?.data?.connection ? (skydark.data.pointsByMember ?? {}) : {};
  const serverRewards: Reward[] = skydark?.data?.connection && skydark.data.rewards
    ? skydark.data.rewards.map((r) => ({
        id: r.id,
        name: r.name,
        points: r.points_required,
        icon: r.icon ?? "",
        memberIds: r.member_ids ?? [],
        taskId: r.task_id ?? undefined,
        repeatable: r.repeatable ?? true,
        redeemedBy: r.redeemed_by ?? [],
        progress: r.progress ?? {},
      }))
    : [];
  const chores = skydark?.data?.connection ? (skydark.data.tasks ?? []) : [];
  const points = skydark?.data?.connection ? serverPoints : localPoints;
  const rewards = skydark?.data?.connection ? serverRewards : localRewards;

  useEffect(() => {
    if (!skydark?.data?.connection) try { localStorage.setItem(STORAGE_REWARDS, JSON.stringify(localRewards)); } catch { /* ignore */ }
  }, [skydark?.data?.connection, localRewards]);
  useEffect(() => {
    if (!skydark?.data?.connection) try { localStorage.setItem(STORAGE_POINTS, JSON.stringify(localPoints)); } catch { /* ignore */ }
  }, [skydark?.data?.connection, localPoints]);

  const handleRedeemClick = (memberId: string, rewardId: string) => {
    if (isFeatureLocked("claimRewards")) {
      setPendingRedeem({ memberId, rewardId });
      setShowRedeemPin(true);
    } else {
      void doRedeem(memberId, rewardId);
    }
  };

  const doRedeem = async (memberId: string, rewardId: string) => {
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        await serviceRedeemReward(conn, { member_id: memberId, reward_id: rewardId });
        await skydark?.refetch();
      } catch {
        // leave as-is
      }
      return;
    }
    const reward = localRewards.find((r) => r.id === rewardId);
    if (!reward) return;
    setLocalPoints((prev) => ({ ...prev, [memberId]: Math.max(0, (prev[memberId] ?? 0) - reward.points) }));
    if (!reward.repeatable) {
      setLocalRewards((prev) => prev.map((r) => (r.id === rewardId ? { ...r, redeemedBy: [...r.redeemedBy, memberId] } : r)));
    }
  };

  const handleRedeemPinVerify = (pin: string): boolean => {
    if (!verifyPin(pin)) return false;
    setShowRedeemPin(false);
    if (pendingRedeem) {
      void doRedeem(pendingRedeem.memberId, pendingRedeem.rewardId);
      setPendingRedeem(null);
    }
    return true;
  };

  const requestAddReward = () => {
    if (isFeatureLocked("addRewards")) {
      setPendingManageAction("add");
      setShowManagePin(true);
    } else {
      setEditing(null);
      setAddModalOpen(true);
    }
  };

  const requestEditReward = (reward: Reward) => {
    if (isFeatureLocked("addRewards")) {
      setPendingManageAction({ edit: reward });
      setShowManagePin(true);
    } else {
      setEditing(reward);
      setAddModalOpen(true);
    }
  };

  const handleDeleteReward = async (rewardId: string) => {
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        await serviceDeleteReward(conn, rewardId);
        await skydark?.refetch();
      } catch {
        return;
      }
    } else {
      setLocalRewards((prev) => prev.filter((r) => r.id !== rewardId));
    }
    setAddModalOpen(false);
  };

  const requestDeleteReward = (rewardId: string) => {
    if (isFeatureLocked("addRewards")) {
      setPendingManageAction({ delete: rewardId });
      setShowManagePin(true);
    } else {
      handleDeleteReward(rewardId);
    }
  };

  const handleManagePinVerify = (pin: string): boolean => {
    if (!verifyPin(pin)) return false;
    setShowManagePin(false);
    if (pendingManageAction === "add") {
      setEditing(null);
      setAddModalOpen(true);
    } else if (pendingManageAction && "edit" in pendingManageAction) {
      setEditing(pendingManageAction.edit);
      setAddModalOpen(true);
    } else if (pendingManageAction && "delete" in pendingManageAction) {
      handleDeleteReward(pendingManageAction.delete);
    } else if (pendingManageAction) {
      void doSaveReward(pendingManageAction.save, pendingManageAction.id);
    }
    setPendingManageAction(null);
    return true;
  };

  const getManagePinTitle = () => {
    if (pendingManageAction === "add") return "Enter PIN to add reward";
    if (pendingManageAction && "delete" in pendingManageAction) return "Enter PIN to delete reward";
    if (pendingManageAction && "edit" in pendingManageAction) return "Enter PIN to edit reward";
    if (pendingManageAction && "save" in pendingManageAction) return "Enter PIN to save reward";
    return "Enter PIN";
  };

  const handleSaveReward = (data: RewardDraft) => {
    const id = editing?.id;
    if (isFeatureLocked("addRewards")) {
      setPendingManageAction({ save: data, id });
      setShowManagePin(true);
    } else {
      void doSaveReward(data, id);
    }
  };

  const doSaveReward = async (data: RewardDraft, id?: string) => {
    const conn = skydark?.data?.connection;
    if (conn) {
      const payload = {
        name: data.name,
        points_required: data.points,
        icon: data.icon ?? "",
        member_ids: data.memberIds,
        task_id: data.taskId ?? "",
        repeatable: data.repeatable,
      };
      try {
        if (id) await serviceUpdateReward(conn, { reward_id: id, ...payload });
        else await serviceAddReward(conn, payload);
        await skydark?.refetch();
      } catch {
        return;
      }
    } else if (id) {
      setLocalRewards((prev) => prev.map((r) => (r.id === id ? { ...r, ...data } : r)));
    } else {
      setLocalRewards((prev) => [...prev, { ...data, id: `r${Date.now()}`, redeemedBy: [], progress: {} }]);
    }
    setAddModalOpen(false);
  };

  /** Who can see a reward: the chore's owner, or the chosen people (everyone if none). */
  const isFor = (r: Reward, memberId: string) => {
    if (!r.repeatable && r.redeemedBy.includes(memberId)) return false;
    if (r.taskId) return chores.find((c) => c.id === r.taskId)?.assignee_id === memberId;
    return !r.memberIds.length || r.memberIds.includes(memberId);
  };
  const orphaned = rewards.filter((r) => r.taskId && !chores.some((c) => c.id === r.taskId));

  const manageButtons = (r: Reward) => (
    <>
      <button type="button" onClick={() => requestEditReward(r)} className="btn-ghost" aria-label={`Edit ${r.name}`}>
        Edit
      </button>
      <button type="button" onClick={() => requestDeleteReward(r.id)} className="btn-ghost text-red-600 hover:bg-red-50" aria-label={`Delete ${r.name}`}>
        Delete
      </button>
    </>
  );

  return (
    <div className="h-full">
      <h2 className="text-lg font-semibold text-skydark-text mb-4">Rewards</h2>
      {rewards.length === 0 && (
        <div className="rounded-card border-2 border-dashed border-gray-200 px-4 py-8 mb-4 text-center">
          <p className="font-medium text-skydark-text">No rewards yet</p>
          <p className="mt-1 text-sm text-skydark-text-secondary">
            Add something to work toward, like a movie night or extra screen time, with the + button.
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {familyMembers.map((m) => {
          const balance = points[m.id] ?? 0;
          return (
            <section key={m.id} className="rounded-card bg-white shadow-skydark p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full flex items-center justify-center font-semibold shrink-0" style={avatarStyle(m.color)}>
                  {m.initial}
                </div>
                <div>
                  <h3 className="font-medium text-skydark-text">{m.name}</h3>
                  <StarRow value={balance} label={m.name} />
                </div>
              </div>
              <ul className="space-y-2">
                {rewards.filter((r) => isFor(r, m.id)).map((r) => {
                  const have = r.taskId ? (r.progress[m.id] ?? 0) : balance;
                  const ready = have >= r.points;
                  const chore = chores.find((c) => c.id === r.taskId);
                  return (
                    <li key={r.id} className={`rounded-xl border-2 p-3 ${ready ? "border-yellow-400" : "border-gray-100"}`}>
                      <div className="flex items-center gap-3">
                        <span className={`text-3xl ${ready ? "" : "opacity-60"}`} aria-hidden>{r.icon || "🎁"}</span>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-skydark-text">{r.name}</div>
                          {chore && <div className="text-sm text-skydark-text-secondary">{`${chore.icon ?? ""} ${chore.title}`}</div>}
                          {!r.repeatable && <div className="text-sm text-skydark-text-secondary">One-off</div>}
                          <StarRow value={have} max={r.points} label={r.name} />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1 mt-2">
                        {manageButtons(r)}
                        {ready ? (
                          <button type="button" onClick={() => handleRedeemClick(m.id, r.id)} className="btn-primary" title={`Redeem for ${m.name}`}>
                            Redeem
                          </button>
                        ) : (
                          <span className="text-sm text-skydark-text-secondary px-2">{r.points - have} more</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {orphaned.length > 0 && (
        <section className="mt-4">
          <h3 className="text-sm font-medium text-skydark-text-secondary mb-2">Needs a new chore</h3>
          {orphaned.map((r) => (
            <div key={r.id} className="flex items-center gap-2 p-3 rounded-card bg-white shadow-skydark mb-2">
              <span className="flex-1 text-skydark-text">{`${r.icon || "🎁"} ${r.name}`}</span>
              {manageButtons(r)}
            </div>
          ))}
        </section>
      )}

      <RewardModal
        open={addModalOpen}
        reward={editing}
        members={familyMembers}
        chores={chores}
        onClose={() => setAddModalOpen(false)}
        onSave={handleSaveReward}
      />

      <FloatingActionButton
        items={[
          {
            label: "Add reward",
            icon: <span>+</span>,
            onClick: requestAddReward,
          },
        ]}
      />

      <PinPrompt
        open={showRedeemPin}
        onClose={() => { setShowRedeemPin(false); setPendingRedeem(null); }}
        onVerify={handleRedeemPinVerify}
        title="Enter PIN to redeem reward"
      />

      <PinPrompt
        open={showManagePin}
        onClose={() => { setShowManagePin(false); setPendingManageAction(null); }}
        onVerify={handleManagePinVerify}
        title={getManagePinTitle()}
      />
    </div>
  );
}
