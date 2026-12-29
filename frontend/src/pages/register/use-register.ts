import { useNavigate } from 'react-router-dom'
import { setSession } from '@/entities/session/model'
import { authApi } from '@/shared/api/endpoints'
import { useApiMutation } from '@/shared/hooks'
import type { RegisterPayload } from '@/shared/types/api'

export function useRegisterPage() {
  const navigate = useNavigate()

  const mutation = useApiMutation({
    mutationFn: authApi.register,
    successMessage: 'Account created',
    onSuccess: (data) => {
      setSession({ user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken })
      navigate('/dashboard', { replace: true })
    },
  })

  const submit = (values: RegisterPayload) => mutation.mutate(values)

  return { mutation, submit }
}
