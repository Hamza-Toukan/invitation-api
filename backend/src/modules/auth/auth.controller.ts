import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  applyDecorators,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiExtraModels,
  getSchemaPath,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { SendOtpDto, VerifyOtpDto, UpdateProfileDto } from './dto';
import {
  SendOtpResponseDto,
  VerifyOtpResponseDto,
  UserProfileDto,
} from './dto/auth-response.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';

function ApiAuthResult(
  status: number,
  description: string,
  model: typeof SendOtpResponseDto | typeof VerifyOtpResponseDto | typeof UserProfileDto,
) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status,
      description,
      schema: {
        type: 'object',
        required: ['success', 'statusCode', 'message', 'timestamp', 'data'],
        properties: {
          success: { type: 'boolean', example: true },
          statusCode: { type: 'integer', example: status },
          message: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
          data: { $ref: getSchemaPath(model) },
        },
      },
    }),
  );
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('otp/send')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Send a login OTP to a registered phone',
    description:
      'Use this from the login page. Sends a six-digit code through the configured provider. An unregistered number must use /auth/signup/otp/send. The resend cooldown is shared by phone number.',
  })
  @ApiAuthResult(200, 'OTP sent successfully', SendOtpResponseDto)
  @ApiResponse({
    status: 400,
    description: 'Validation failed: Invalid phone number format',
  })
  @ApiResponse({
    status: 404,
    description: 'Phone number is not registered. Offer the signup page.',
  })
  @ApiResponse({
    status: 429,
    description: 'Resend cooldown or request rate limit active',
  })
  @ApiResponse({
    status: 503,
    description: 'OTP delivery is unavailable',
  })
  async sendLoginOtp(@Body() dto: SendOtpDto): Promise<SendOtpResponseDto> {
    return this.authService.sendLoginOtp(dto);
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Verify a login OTP and sign in',
    description:
      'Verifies the latest unused login code and returns access and refresh tokens plus the existing account profile and role. Use /auth/signup/otp/verify to create an account.',
  })
  @ApiAuthResult(200, 'OTP successfully verified and JWT tokens issued', VerifyOtpResponseDto)
  @ApiResponse({
    status: 400,
    description: 'Invalid input, wrong code or purpose, expired or used OTP, or maximum attempts exceeded',
  })
  @ApiResponse({ status: 404, description: 'Phone number is not registered. Offer the signup page.' })
  @ApiResponse({ status: 429, description: 'Request rate limit active' })
  async verifyLoginOtp(@Body() dto: VerifyOtpDto): Promise<VerifyOtpResponseDto> {
    return this.authService.verifyLoginOtp(dto);
  }

  @Post('signup/otp/send')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Send a signup OTP to a new phone',
    description:
      'Use this from the signup page. Sends a six-digit signup code through the configured provider. The resend cooldown is shared by phone number.',
  })
  @ApiAuthResult(200, 'Signup OTP sent successfully', SendOtpResponseDto)
  @ApiResponse({ status: 400, description: 'Invalid phone number format' })
  @ApiResponse({ status: 409, description: 'Phone number is already registered. Offer the login page.' })
  @ApiResponse({ status: 429, description: 'Resend cooldown or request rate limit active' })
  @ApiResponse({ status: 503, description: 'OTP delivery is unavailable' })
  async sendSignupOtp(@Body() dto: SendOtpDto): Promise<SendOtpResponseDto> {
    return this.authService.sendSignupOtp(dto);
  }

  @Post('signup/otp/verify')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Verify a signup OTP and create a host account',
    description:
      'Verifies the latest unused signup code and creates a HOST account with access and refresh tokens. Use PATCH /auth/profile with the access token to save the name and email.',
  })
  @ApiAuthResult(201, 'Host account created and signed in', VerifyOtpResponseDto)
  @ApiResponse({
    status: 400,
    description: 'Invalid input, wrong code or purpose, expired or used OTP, or maximum attempts exceeded',
  })
  @ApiResponse({ status: 409, description: 'Phone number is already registered. Offer the login page.' })
  @ApiResponse({ status: 429, description: 'Request rate limit active' })
  async verifySignupOtp(@Body() dto: VerifyOtpDto): Promise<VerifyOtpResponseDto> {
    return this.authService.verifySignupOtp(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get current authenticated user profile',
    description:
      'Extracts and validates JWT Bearer token, returning the authenticated user profile. Can be tested directly from Swagger UI after authorizing with the Bearer token.',
  })
  @ApiAuthResult(200, 'Authenticated user profile retrieved successfully', UserProfileDto)
  @ApiResponse({
    status: 401,
    description: 'Unauthorized: Missing or invalid JWT Bearer token',
  })
  async getMe(
    @CurrentUser('id') userId: string,
  ): Promise<UserProfileDto> {
    return this.authService.getProfile(userId);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update current authenticated user profile',
    description: 'Updates full name and email address for the logged-in user.',
  })
  @ApiAuthResult(200, 'Profile updated successfully', UserProfileDto)
  @ApiResponse({
    status: 401,
    description: 'Unauthorized: Missing or invalid JWT Bearer token',
  })
  async updateProfile(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserProfileDto> {
    return this.authService.updateProfile(userId, dto);
  }
}

