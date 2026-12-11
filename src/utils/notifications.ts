import AsyncStorage from '@react-native-async-storage/async-storage';
import notifee, {
  AndroidImportance,
  AuthorizationStatus,
  RepeatFrequency,
  TimestampTrigger,
  TriggerType,
} from '@notifee/react-native';

const NOTIFICATIONS_ENABLED_KEY = 'PERSONALIZED_NOTIFICATIONS_ENABLED_V1';
const CHANNEL_ID = 'fresh_prompts';
const WEEKLY_IDS = ['prompt-reminder-midweek', 'prompt-reminder-weekend'];

const nextWeekdayAt = (weekday: number, hour: number) => {
  const date = new Date();
  date.setHours(hour, 0, 0, 0);
  const daysUntil = (weekday - date.getDay() + 7) % 7 || 7;
  date.setDate(date.getDate() + daysUntil);
  return date.getTime();
};

const scheduleReminder = async (id: string, timestamp: number, title: string, body: string) => {
  const trigger: TimestampTrigger = {
    type: TriggerType.TIMESTAMP,
    timestamp,
    repeatFrequency: RepeatFrequency.WEEKLY,
  };
  await notifee.createTriggerNotification({
    id,
    title,
    body,
    android: {
      channelId: CHANNEL_ID,
      pressAction: { id: 'open-prompts' },
    },
  }, trigger);
};

export const arePersonalizedNotificationsEnabled = async () =>
  (await AsyncStorage.getItem(NOTIFICATIONS_ENABLED_KEY)) === 'true';

export const disablePersonalizedNotifications = async () => {
  await Promise.all(WEEKLY_IDS.map(id => notifee.cancelNotification(id)));
  await AsyncStorage.setItem(NOTIFICATIONS_ENABLED_KEY, 'false');
};

export const syncPersonalizedNotifications = async (category: string) => {
  if (!category || !(await arePersonalizedNotificationsEnabled())) return;

  await notifee.createChannel({
    id: CHANNEL_ID,
    name: 'Fresh prompts',
    importance: AndroidImportance.DEFAULT,
  });
  await scheduleReminder(
    WEEKLY_IDS[0],
    nextWeekdayAt(4, 19),
    `Fresh ${category} prompts`,
    `New ${category} ideas are waiting for your next creation.`,
  );
  await scheduleReminder(
    WEEKLY_IDS[1],
    nextWeekdayAt(6, 11),
    `Weekend ${category} picks`,
    `Explore fresh ${category} prompts picked for you.`,
  );
};

export const enablePersonalizedNotifications = async (category: string) => {
  const settings = await notifee.requestPermission();
  const granted = settings.authorizationStatus === AuthorizationStatus.AUTHORIZED
    || settings.authorizationStatus === AuthorizationStatus.PROVISIONAL;
  if (!granted) return false;

  await AsyncStorage.setItem(NOTIFICATIONS_ENABLED_KEY, 'true');
  await syncPersonalizedNotifications(category);
  return true;
};
