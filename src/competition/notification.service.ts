export interface NotificationService {
  sendLicences(
    notifications: { phone?: string; licenceNo: string }[],
  ): Promise<void>;
  emitLicencesIssued(event: {
    licences: { phone?: string; licenceNo: string }[];
    actorName: string;
    tournamentName: string;
    organizationId: string;
  }): Promise<void>;
}

export const NOTIFICATION_SERVICE = 'NOTIFICATION_SERVICE';

export class NoopNotificationService implements NotificationService {
  sendLicences(
    notifications: { phone?: string; licenceNo: string }[],
  ): Promise<void> {
    void notifications;
    return Promise.resolve();
  }

  emitLicencesIssued(event: {
    licences: { phone?: string; licenceNo: string }[];
    actorName: string;
    tournamentName: string;
    organizationId: string;
  }): Promise<void> {
    void event;
    return Promise.resolve();
  }
}
