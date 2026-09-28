import * as bcrypt from 'bcryptjs';

export abstract class HashFactory {
  static async hashPwd(password: string): Promise<string> {
    const salt = await bcrypt.genSalt(10);
    return bcrypt.hash(password, salt);
  }

  static async isRightPwd(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }
}