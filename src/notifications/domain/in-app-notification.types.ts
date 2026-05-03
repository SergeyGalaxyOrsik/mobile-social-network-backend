export type NotificationListRow = {
  readonly notification_id: string;
  readonly type_code: string;
  readonly actor_user_id: string | null;
  readonly title: string;
  readonly body: string;
  readonly payload: Record<string, unknown>;
  readonly read_at: Date | null;
  readonly created_at: Date;
};

export type NotificationPreferenceRow = {
  readonly type_code: string;
  readonly push_enabled: boolean;
  readonly in_app_enabled: boolean;
};
