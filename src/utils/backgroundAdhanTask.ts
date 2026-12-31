import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import { scheduleAdhanNotifications } from './adhanScheduler';

export const ADHAN_BACKGROUND_TASK = 'ADHAN_BACKGROUND_TASK';

TaskManager.defineTask(ADHAN_BACKGROUND_TASK, async () => {
  try {
    await scheduleAdhanNotifications();
    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerBackgroundAdhanTask(): Promise<void> {
  try {
    const status = await BackgroundFetch.getStatusAsync();
    if (
      status === BackgroundFetch.BackgroundFetchStatus.Restricted ||
      status === BackgroundFetch.BackgroundFetchStatus.Denied
    ) {
      return;
    }
    const registered = await TaskManager.isTaskRegisteredAsync(ADHAN_BACKGROUND_TASK);
    if (!registered) {
      await BackgroundFetch.registerTaskAsync(ADHAN_BACKGROUND_TASK, {
        minimumInterval: 15 * 60,
        stopOnTerminate: false,
        startOnBoot: true,
      });
    }
  } catch {
    // Ignore registration errors.
  }
}