export interface Reward {
  id: string;
  name: string;
  /** Stars needed, or for a chore-linked reward, times the chore must be done. */
  points: number;
  icon?: string;
  /** Empty means everyone. Ignored when taskId is set. */
  memberIds: string[];
  taskId?: string;
  /** False for a one-off reward. */
  repeatable: boolean;
  /** Members who already claimed a one-off reward. */
  redeemedBy: string[];
  /** Chore-linked progress per member. */
  progress: Record<string, number>;
}

export type RewardDraft = Omit<Reward, "id" | "redeemedBy" | "progress">;
