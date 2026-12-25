export type LearningCategory =
  | 'dsa'
  | 'system_design'
  | 'code_review'
  | 'english_vocab'
  | 'english_interview';

export type Difficulty = 'easy' | 'medium' | 'hard';
export type SrsRating =
  | 'forgot'
  | 'hard'
  | 'good'
  | 'easy'
  | 'requeue'
  | 'mastered';
export type StudyAction = 'requeue' | 'next' | 'reset';
export type NoteSourceType =
  | 'book'
  | 'article'
  | 'interview_feedback'
  | 'general';

export const DAILY_TARGETS = {
  srs: 5,
  quiz: 1,
  reading: 1,
} as const;

export type UserRole = 'user' | 'super_admin';
export type AiAccessStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  ai_access_status: AiAccessStatus;
  created_at: string;
}

export interface LearningItem {
  id: string;
  user_id: string | null;
  category: LearningCategory;
  difficulty: Difficulty | null;
  title: string | null;
  prompt: string;
  options: string[] | null;
  correct_option_index: number | null;
  answer: string;
  tags: string[];
  created_at: string;
}

export interface StudyProgress {
  id: string;
  user_id: string;
  item_id: string;
  next_review_at: string;
  interval_days: number;
  ease_factor: number;
  repetitions: number;
  last_result: SrsRating | null;
  is_mastered: boolean;
  last_counted_date: string | null;
  updated_at: string;
}

export interface LearningItemWithProgress extends LearningItem {
  progress: StudyProgress | null;
}

export interface KnowledgeNote {
  id: string;
  user_id: string;
  title: string;
  source_type: NoteSourceType;
  author_or_ref: string | null;
  summary_md: string;
  action_items: string[];
  is_read: boolean;
  first_read_at: string | null;
  tags: string[];
  created_at: string;
}

export interface DailyLog {
  id: string | null;
  log_date: string;
  srs_done: number;
  quiz_done: number;
  reading_done: number;
  completed_at: string | null;
}

export interface SprintSummary {
  todayLog: DailyLog;
  streak: number;
  dueCount: number;
  targets: {
    srs: number;
    quiz: number;
    reading: number;
  };
}
