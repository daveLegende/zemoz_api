export abstract class IOrganizationAccountService {
  abstract fetchDashboard(organizationId: string): Promise<{
    tresorerie: number;
    expositionOuverte: number;
    disponible: number;
  }>;
}
