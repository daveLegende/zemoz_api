import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

export type LicenceKind = 'player' | 'team';

@Injectable()
export class LicenceService {
  async next(manager: EntityManager, kind: LicenceKind): Promise<string> {
    const sequence =
      kind === 'player' ? 'player_licence_seq' : 'team_licence_seq';
    const prefix = kind === 'player' ? 'PP' : 'EQ';
    const [row] = await manager.query('SELECT nextval($1::regclass) AS value', [
      sequence,
    ]);
    const number = String(row.value);
    return `${prefix}-${number}${this.checkDigit(number)}`;
  }

  isValidLicence(value: string): boolean {
    const match = /^(PP|EQ)-([0-9]+)([0-9])$/.exec(value ?? '');
    if (!match) return false;
    return match[1] === 'PP' || match[1] === 'EQ'
      ? this.checkDigit(match[2]) === match[3]
      : false;
  }

  private checkDigit(number: string): string {
    let sum = 0;
    let doubleDigit = true;
    for (let index = number.length - 1; index >= 0; index -= 1) {
      let digit = Number(number[index]);
      if (doubleDigit) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      doubleDigit = !doubleDigit;
    }
    return String((10 - (sum % 10)) % 10);
  }
}
