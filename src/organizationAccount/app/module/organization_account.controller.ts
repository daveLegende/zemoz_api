export abstract class IOrganizationAccountController {
  abstract dashboard(organizationId: string): Promise<{
    tresorerie: number;
    expositionOuverte: number;
    disponible: number;
  }>;
}
