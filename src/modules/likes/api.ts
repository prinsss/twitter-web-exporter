import { timelineInterceptor } from '@/utils/timeline';

// https://twitter.com/i/api/graphql/lVf2NuhLoYVrpN4nO7uw0Q/Likes
// https://api.x.com/graphql/JC4jKZiUhFNErXNu86ki5g/likesQuery
export const LikesInterceptor = timelineInterceptor(['Likes', 'likesQuery']);
