import { OrganizationAccount, asMoney } from '../domain';

export abstract class OrganizationAccountFactory {
  static getDashboard(account: OrganizationAccount): {
    tresorerie: number;
    expositionOuverte: number;
    disponible: number;
  } {
    const tresorerie = asMoney(account.tresorerie);
    const expositionOuverte = asMoney(account.expositionOuverte);
    return {
      tresorerie,
      expositionOuverte,
      disponible: tresorerie - expositionOuverte,
    };
  }
}
