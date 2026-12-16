import pytest


@pytest.mark.parametrize('method,path,body',[
    ('get','/brands',None),
    ('post','/brands',{'name':'Not a brand workspace'}),
    ('get','/categories',None),
])
def test_creator_workspace_cannot_use_brand_catalog(client,register,method,path,body):
    register('creator-boundary@example.com')
    workspace=client.post('/api/v1/workspaces',json={'name':'Creator','kind':'creator'}).json()
    response=client.request(method,'/api/v1/workspaces/'+workspace['id']+'/catalog'+path,**({'json':body} if body else {}))
    assert response.status_code == 403
    assert response.json()['error']['code'] == 'brand_workspace_required'
