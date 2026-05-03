/**
 * Примеры тел ответов NestJS HttpException (Exception filter) для OpenAPI.
 */
export const ErrorExamples = {
  badRequestValidation: {
    summary: 'Ошибка валидации',
    description:
      'ValidationPipe: неверный формат полей или ограничения class-validator',
    value: {
      statusCode: 400,
      message: [
        'email must be an email',
        'password must be longer than or equal to 8 characters',
      ],
      error: 'Bad Request',
    },
  },
  badRequestWhitelist: {
    summary: 'Лишнее поле в теле',
    description: 'forbidNonWhitelisted — неизвестные свойства в JSON',
    value: {
      statusCode: 400,
      message: ['property extraField should not exist'],
      error: 'Bad Request',
    },
  },
  badRequestHashtag: {
    summary: 'Недопустимый хэштег в пути',
    description:
      'Сегмент hashtag должен быть 1–191 символов: строчные латинские буквы, цифры, подчёркивание',
    value: {
      statusCode: 400,
      message: 'Invalid hashtag',
      error: 'Bad Request',
    },
  },
  unauthorizedCredentials: {
    summary: 'Неверный логин или пароль',
    value: {
      statusCode: 401,
      message: 'Invalid credentials',
      error: 'Unauthorized',
    },
  },
  unauthorizedJwt: {
    summary: 'Нет или невалидный JWT',
    description:
      'Нет заголовка Authorization: Bearer или просрочен/битый токен',
    value: {
      statusCode: 401,
      message: 'Unauthorized',
      error: 'Unauthorized',
    },
  },
  conflictEmail: {
    summary: 'Email уже занят',
    value: {
      statusCode: 409,
      message: 'Email already registered',
      error: 'Conflict',
    },
  },
  conflictUsername: {
    summary: 'Имя пользователя занято',
    value: {
      statusCode: 409,
      message: 'Username already taken',
      error: 'Conflict',
    },
  },
  conflictUnique: {
    summary: 'Нарушение уникальности (БД)',
    value: {
      statusCode: 409,
      message: 'Email or username already in use',
      error: 'Conflict',
    },
  },
} as const;

type ErrorExampleEntry = {
  summary: string;
  description?: string;
  value: Record<string, unknown>;
};

export const jsonErrorContent = (
  examples: Record<string, ErrorExampleEntry>,
) => ({
  'application/json': {
    examples,
  },
});
