// import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
// import { JwtService } from '@nestjs/jwt';
// import moment from 'moment';
// import { Resend } from 'resend';
// import { IAccountRepository, Account } from '../../../domain';
// import { IOtpRepository } from '../../../../otp/domain';
// import { TwilioService } from '../../../../twilio/twilio.service';
// import { OtpFactory } from '../../../../otp/adapter/otp.factory';
// import { OtpAccountDto, SendOtpDTo, VerifyOtpDTo } from '../../../../otp/adapter/dto';

// @Injectable()
// export class AuthService {
//   private resend = new Resend(process.env.RESEND_API_KEY);

//   constructor(
//     private accountRepository: IAccountRepository,
//     private otpRepository: IOtpRepository,
//     private twilioService: TwilioService,
//     private jwtService: JwtService,
//   ) {}

//   async validateUser(identifier: string, password: string): Promise<Account> {
//     if (!identifier || !password) {
//       throw new BadRequestException('Identifier and password are required');
//     }

//     let account = await this.accountRepository.accounts.findOneBy({ email: identifier });
//     if (!account) {
//       account = await this.accountRepository.accounts.findOneBy({ phone: identifier });
//     }

//     if (!account) {
//       throw new BadRequestException('Account not found');
//     }

//     if (!account.password) {
//       throw new BadRequestException('Invalid credentials');
//     }

//     const isPasswordValid = await HashFactory.isRightPwd(password, account.password);
//     if (!isPasswordValid) {
//       throw new BadRequestException('Invalid credentials');
//     }

//     return account;
//   }

//   async login(account: Account): Promise<{ accessToken: string; refreshToken: string; account: Account }> {
//     const payload = {
//       sub: account.id,
//       email: account.email,
//       phone: account.phone,
//       platformRole: account.platformRole,
//     };

//     const accessToken = this.jwtService.sign(payload, {
//       secret: process.env.JWT_SECRET,
//       expiresIn: '30d',
//     });

//     const refreshToken = this.jwtService.sign(payload, {
//       secret: process.env.JWT_REFRESH_SECRET,
//       expiresIn: '7d',
//     });

//     return {
//       accessToken,
//       refreshToken,
//       account,
//     };
//   }

//   async refreshTokens(refreshToken: string) {
//     try {
//       const payload = this.jwtService.verify(refreshToken, { secret: process.env.JWT_REFRESH_SECRET });

//       const newAccessToken = this.jwtService.sign(
//         { sub: payload.sub, email: payload.email, phone: payload.phone, platformRole: payload.platformRole },
//         { secret: process.env.JWT_SECRET, expiresIn: '30d' }
//       );

//       const newRefreshToken = this.jwtService.sign(
//         { sub: payload.sub, email: payload.email, phone: payload.phone, platformRole: payload.platformRole },
//         { secret: process.env.JWT_REFRESH_SECRET, expiresIn: '7d' }
//       );

//       return {
//         accessToken: newAccessToken,
//         refreshToken: newRefreshToken,
//       };
//     } catch (error) {
//       throw new UnauthorizedException('Invalid refresh token');
//     }
//   }

//   async sendOTP(data: SendOtpDTo): Promise<any> {
//     const { email, phone } = data;

//     if (!email && !phone) {
//       throw new BadRequestException('Email or phone is required to send OTP');
//     }

//     if (email) {
//       const account = await this.accountRepository.accounts.findOneBy({ email });
//       if (account) {
//         throw new ConflictException('Cet utilisateur existe déjà, veuillez vous connecter');
//       }

//       const existed = await this.otpRepository.otps.findOneBy({ email });
//       if (existed) {
//         if (existed.expiresAt > new Date()) {
//           throw new BadRequestException('Un code a déjà été envoyé. Veuillez attendre 5 minutes avant de réessayer.');
//         }
//         await this.otpRepository.otps.remove(existed);
//       }

//       const otp = Math.floor(1000 + Math.random() * 9000).toString();
//       const otpExpirationTime = moment().add(5, 'minutes').toDate();

//       try {
//         const { error } = await this.resend.emails.send({
//           from: 'noreply@petitpoto.pro',
//           to: email,
//           subject: 'Votre code de vérification',
//           html: `
//             <div style="font-family: sans-serif; max-width: 400px; margin: auto; padding: 24px;">
//               <h2 style="color: #047930;">Code de vérification</h2>
//               <p>Utilisez ce code pour vous connecter :</p>
//               <div style="font-size: 36px; font-weight: bold; letter-spacing: 10px; color: #0f2550; margin: 24px 0;">
//                 ${otp}
//               </div>
//               <p>Ce code expire dans <strong>5 minutes</strong>.</p>
//             </div>
//           `,
//         });
//         if (error) {
//           throw new BadRequestException("Impossible d'envoyer l'OTP par email");
//         }
//       } catch (err) {
//         throw new BadRequestException("Impossible d'envoyer l'OTP par email");
//       }

//       const datas = new OtpAccountDto();
//       datas.code = otp;
//       datas.email = email;
//       datas.isVerified = false;
//       datas.expiresAt = otpExpirationTime;

//       return await this.otpRepository.otps.create(await OtpFactory.create(datas));
//     } else if (phone) {
//       const account = await this.accountRepository.accounts.findOneBy({ phone });
//       if (account) {
//         throw new ConflictException('Cet utilisateur existe déjà, veuillez vous connecter');
//       }

//       const existed = await this.otpRepository.otps.findOneBy({ phone });
//       if (existed) {
//         if (existed.expiresAt > new Date()) {
//           throw new BadRequestException('Un code a déjà été envoyé. Veuillez ré-essayer plus tard.');
//         }
//         await this.otpRepository.otps.remove(existed);
//       }

//       const otp = Math.floor(1000 + Math.random() * 9000).toString();
//       const otpExpirationTime = moment().add(5, 'minutes').toDate();

//       await this.twilioService.sendOtp(phone, otp);

//       const datas = new OtpAccountDto();
//       datas.code = otp;
//       datas.phone = phone;
//       datas.isVerified = false;
//       datas.expiresAt = otpExpirationTime;

//       return await this.otpRepository.otps.create(await OtpFactory.create(datas));
//     }
//   }

//   async verifyOtp(data: VerifyOtpDTo): Promise<boolean> {
//     const { code, email, phone } = data;

//     let otp;
//     if (email) {
//       otp = await this.otpRepository.otps.findOne({ where: { email, code } });
//     } else if (phone) {
//       otp = await this.otpRepository.otps.findOne({ where: { phone, code } });
//     }

//     if (!otp) {
//       throw new BadRequestException('Code incorrect');
//     }

//     if (otp.expiresAt < new Date()) {
//       throw new BadRequestException('OTP expiré');
//     }

//     if (otp.isVerified) {
//       throw new BadRequestException('OTP déjà utilisé');
//     }

//     otp.isVerified = true;
//     await this.otpRepository.otps.update(otp);

//     return true;
//   }
// }



import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomInt } from 'crypto';
import { Resend } from 'resend';
import { IAccountRepository, Account } from '../../../domain';
import { PlatformRole } from '../../../domain/account.enum';
import { IOtpRepository } from '../../../../otp/domain';
import { TwilioService } from '../../../../twilio/twilio.service';
import { OtpFactory } from '../../../../otp/adapter/otp.factory';
import { OtpAccountDto, SendOtpDTo, VerifyOtpDTo } from '../../../../otp/adapter/dto';
import { HashFactory } from '../../guard/hash.factory';
import { RegisterAccountDTO } from '../../dto';

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const ACCESS_TOKEN_TTL = '10d';
const REFRESH_TOKEN_TTL = '30d';

@Injectable()
export class AuthService {
  private resend = new Resend(process.env.RESEND_API_KEY);

  // Compteur d'essais OTP en mémoire (par instance).
  // Si tu déploies sur plusieurs instances, remplace par une colonne `attempts` en base ou Redis.
  private otpAttempts = new Map<string, number>();

  constructor(
    private accountRepository: IAccountRepository,
    private otpRepository: IOtpRepository,
    private twilioService: TwilioService,
    private jwtService: JwtService,
  ) {}

  // ---------------------------------------------------------------------------
  // Auth
  // ---------------------------------------------------------------------------

  async register(data: RegisterAccountDTO): Promise<Omit<Account, 'password'>> {
    const phoneExists = await this.accountRepository.accounts.findOneBy({ phone: data.phone });
    const emailExists = data.email
      ? await this.accountRepository.accounts.findOneBy({ email: data.email })
      : undefined;

    if (phoneExists || emailExists) {
      throw new ConflictException('Un compte existe déjà avec cet email ou téléphone');
    }

    const account = await this.accountRepository.accounts.create({
      ...data,
      password: await HashFactory.hashPwd(data.password),
      solde: 0,
      isActivated: true,
      platformRole: PlatformRole.USER,
    } as Account);

    const { password, ...safeAccount } = account;
    return safeAccount;
  }

  async validateUser(identifier: string, password: string): Promise<Account> {
    if (!identifier || !password) {
      throw new BadRequestException('Identifiant et mot de passe requis');
    }

    let account = await this.accountRepository.accounts.findOneBy({ email: identifier });
    if (!account) {
      account = await this.accountRepository.accounts.findOneBy({ phone: identifier });
    }

    // Message unique pour ne pas révéler quels comptes existent
    if (!account || !account.password) {
      throw new UnauthorizedException('Identifiants invalides');
    }

    const isPasswordValid = await HashFactory.isRightPwd(password, account.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Identifiants invalides');
    }

    return account;
  }

  async login(account: Account): Promise<{
    accessToken: string;
    refreshToken: string;
    account: Omit<Account, 'password'>;
  }> {
    const { accessToken, refreshToken } = this.generateTokens(account);
    const { password: _password, ...safeAccount } = account;
    return { accessToken, refreshToken, account: safeAccount };
  }

  async refreshTokens(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token invalide');
    }

    let payload: { sub: string };
    try {
      payload = this.jwtService.verify(refreshToken, { secret: process.env.JWT_REFRESH_SECRET });
    } catch {
      throw new UnauthorizedException('Refresh token invalide');
    }

    // On recharge le compte : si supprimé/désactivé, le refresh token ne fonctionne plus,
    // et le rôle est toujours à jour.
    const account = await this.accountRepository.accounts.findOneBy({ id: payload.sub } as any);
    if (!account) {
      throw new UnauthorizedException('Refresh token invalide');
    }

    return this.generateTokens(account);
  }

  private generateTokens(account: Account): { accessToken: string; refreshToken: string } {
    const payload = {
      sub: account.id,
      email: account.email,
      phone: account.phone,
      platformRole: account.platformRole,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_SECRET,
      expiresIn: ACCESS_TOKEN_TTL,
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_REFRESH_SECRET,
      expiresIn: REFRESH_TOKEN_TTL,
    });

    return { accessToken, refreshToken };
  }

  // ---------------------------------------------------------------------------
  // OTP
  // ---------------------------------------------------------------------------

  async sendOTP(data: SendOtpDTo): Promise<{ message: string }> {
    const { email, phone } = data;

    if (!email && !phone) {
      throw new BadRequestException('Email ou téléphone requis pour envoyer un OTP');
    }

    const channel: 'email' | 'phone' = email ? 'email' : 'phone';
    const value = (email ?? phone) as string;
    const criteria = channel === 'email' ? { email: value } : { phone: value };

    const account = await this.accountRepository.accounts.findOneBy(criteria);
    if (account) {
      throw new ConflictException('Cet utilisateur existe déjà, veuillez vous connecter');
    }

    const existed = await this.otpRepository.otps.findOneBy(criteria);
    if (existed) {
      if (existed.expiresAt > new Date()) {
        throw new BadRequestException(
          channel === 'email'
            ? 'Un code a déjà été envoyé. Veuillez attendre 5 minutes avant de réessayer.'
            : 'Un code a déjà été envoyé. Veuillez ré-essayer plus tard.',
        );
      }
      await this.otpRepository.otps.remove(existed);
    }

    const otp = randomInt(100000, 1000000).toString(); // 6 chiffres, cryptographiquement sûr
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    // Envoi d'abord : si l'envoi échoue, on ne stocke rien
    if (channel === 'email') {
      await this.sendEmailOtp(value, otp);
    } else {
      await this.twilioService.sendOtp(value, otp);
    }

    const dto = new OtpAccountDto();
    dto.code = otp;
    dto.isVerified = false;
    dto.expiresAt = expiresAt;
    if (channel === 'email') dto.email = value;
    else dto.phone = value;

    await this.otpRepository.otps.create(await OtpFactory.create(dto));
    this.otpAttempts.delete(`${channel}:${value}`);

    // Ne JAMAIS renvoyer le code au client
    return { message: 'Code envoyé' };
  }

  async verifyOtp(data: VerifyOtpDTo): Promise<boolean> {
    const { code, email, phone } = data;

    if (!code || (!email && !phone)) {
      throw new BadRequestException('Code et email ou téléphone requis');
    }

    const channel: 'email' | 'phone' = email ? 'email' : 'phone';
    const value = (email ?? phone) as string;
    const key = `${channel}:${value}`;

    // On cherche l'OTP par identifiant seulement, puis on compare le code
    // (nécessaire pour compter les essais ratés).
    const otp = await this.otpRepository.otps.findOneBy(
      channel === 'email' ? { email: value } : { phone: value },
    );

    if (!otp) {
      throw new BadRequestException('Code incorrect');
    }

    if (otp.expiresAt < new Date()) {
      this.otpAttempts.delete(key);
      throw new BadRequestException('OTP expiré');
    }

    if (otp.isVerified) {
      throw new BadRequestException('OTP déjà utilisé');
    }

    const attempts = this.otpAttempts.get(key) ?? 0;
    if (attempts >= OTP_MAX_ATTEMPTS) {
      await this.otpRepository.otps.remove(otp);
      this.otpAttempts.delete(key);
      throw new BadRequestException('Trop de tentatives. Demandez un nouveau code.');
    }

    if (otp.code !== String(code)) {
      this.otpAttempts.set(key, attempts + 1);
      throw new BadRequestException('Code incorrect');
    }

    otp.isVerified = true;
    await this.otpRepository.otps.update(otp);
    this.otpAttempts.delete(key);

    return true;
  }

  private async sendEmailOtp(email: string, otp: string): Promise<void> {
    try {
      const { error } = await this.resend.emails.send({
        from: 'noreply@petitpoto.pro',
        to: email,
        subject: 'Votre code de vérification',
        html: `
          <div style="font-family: sans-serif; max-width: 400px; margin: auto; padding: 24px;">
            <h2 style="color: #047930;">Code de vérification</h2>
            <p>Utilisez ce code pour vous connecter :</p>
            <div style="font-size: 36px; font-weight: bold; letter-spacing: 10px; color: #0f2550; margin: 24px 0;">
              ${otp}
            </div>
            <p>Ce code expire dans <strong>5 minutes</strong>.</p>
          </div>
        `,
      });
      if (error) throw new Error(error.message);
    } catch {
      throw new BadRequestException("Impossible d'envoyer l'OTP par email");
    }
  }
}