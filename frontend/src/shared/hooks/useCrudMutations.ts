import type { QueryKey } from '@tanstack/react-query'
import { useApiMutation } from './useApiMutation'

export type EntityId = number | string

type EntityWithId<TId extends EntityId = EntityId> = { id: TId }

export type CrudEditor<TEntity extends EntityWithId = EntityWithId> = {
  editing: TEntity | null
  closeAfterSave: () => void
}

export type CrudDetailDrawer<TDetail extends EntityWithId = EntityWithId> = {
  open: boolean
  detail: TDetail | null
  refresh: () => unknown
  close: () => void
}

export type CrudSaveVariables<TForm extends object, TEntity extends EntityWithId> = {
  values: TForm
  editing: TEntity | null
}

export type CrudMutationsOptions<
  TForm extends object,
  TEntity extends EntityWithId,
  TSaveResult extends EntityWithId,
  TDetail extends EntityWithId = TSaveResult,
> = {
  editor: CrudEditor<TEntity>
  detailDrawer?: CrudDetailDrawer<TDetail>
  save: (values: TForm, editing: TEntity | null) => Promise<TSaveResult>
  createdMessage: string
  updatedMessage: string
  remove: (id: TEntity['id']) => Promise<unknown>
  removeSuccessMessage: string
  invalidateKeys: readonly QueryKey[]
  removeBehavior?: 'close' | 'refresh'
  onSaved?: (result: TSaveResult, variables: CrudSaveVariables<TForm, TEntity>) => void
}

export function useCrudMutations<
  TForm extends object,
  TEntity extends EntityWithId,
  TSaveResult extends EntityWithId,
  TDetail extends EntityWithId = TSaveResult,
>({
  editor,
  detailDrawer,
  save,
  createdMessage,
  updatedMessage,
  remove,
  removeSuccessMessage,
  invalidateKeys,
  removeBehavior = 'close',
  onSaved,
}: CrudMutationsOptions<TForm, TEntity, TSaveResult, TDetail>) {
  const saveMutation = useApiMutation<TSaveResult, CrudSaveVariables<TForm, TEntity>>({
    mutationFn: ({ values, editing }) => save(values, editing),
    successMessage: (_result, variables) => (variables.editing ? updatedMessage : createdMessage),
    invalidateKeys,
    onSuccess: (result, variables) => {
      editor.closeAfterSave()
      if (detailDrawer?.open && detailDrawer.detail?.id === result.id) {
        void detailDrawer.refresh()
      }
      onSaved?.(result, variables)
    },
  })

  const removeMutation = useApiMutation<unknown, TEntity['id']>({
    mutationFn: remove,
    successMessage: removeSuccessMessage,
    invalidateKeys,
    onSuccess: (_result, id) => {
      if (!detailDrawer?.open || detailDrawer.detail?.id !== id) return
      if (removeBehavior === 'refresh') {
        void detailDrawer.refresh()
      } else {
        detailDrawer.close()
      }
    },
  })

  return {
    saveMutation,
    removeMutation,
    save: (values: TForm) => saveMutation.mutate({ values, editing: editor.editing }),
    remove: (id: TEntity['id']) => removeMutation.mutate(id),
  }
}
